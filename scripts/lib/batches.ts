import { v2 as cloudinary } from "cloudinary";
import { Fabric } from "../../src/lib/Fabric";
import { SyncBatch } from "../../src/lib/Sync";

/**
 * Batch lifecycle, shared by the sync script and the admin page's Publish / Discard buttons.
 * Callers must have connected Mongoose and configured Cloudinary. Callers refresh the storefront cache afterwards.
 */

/** One retired batch: how many fabrics were archived and how many Cloudinary images were deleted. */
export interface RemovedBatch {
  key: string;
  weekKey: string;
  fabrics: number;
  images: number;
}

export interface PublishResult {
  published: number;
  purged: number;
  removed: RemovedBatch[];
}

/** Log text shared by the sync script, the admin Publish button and scripts/publish-batch.ts. */
export function publishMessage(r: PublishResult): string {
  const removed = r.removed.map((b) => `${b.key} (${b.fabrics} fabrics, ${b.images} images)`).join(", ");
  return `Published ${r.published} fabric(s). ${removed ? `Removed ${removed}.` : "Nothing removed."}`;
}

/** Numbers for SyncLog.counts. */
export function publishCounts(r: PublishResult): Record<string, number> {
  return {
    published: r.published,
    removedBatches: r.removed.length,
    removedFabrics: r.removed.reduce((s, b) => s + b.fabrics, 0),
    removedImages: r.removed.reduce((s, b) => s + b.images, 0),
  };
}

/** Makes a staged batch live: its named fabrics go from "draft" to "published" and become the new arrivals. */
export async function publishBatch(key: string, keep: number): Promise<PublishResult> {
  const batch = await SyncBatch.findOne({ key });
  if (!batch) throw new Error(`No sync batch "${key}"`);
  if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}, only a staged batch can be published`);

  const res = await Fabric.updateMany(
    { fabricId: { $in: batch.fabricIds }, status: "draft" },
    { $set: { status: "published", newArrival: true } },
  );
  // Only fabrics from OTHER weeks stop being "new" (earlier pushes of the same week stay new). Older records
  // (no batchKey) are never touched.
  const sameWeek = new RegExp(`^${batch.weekKey}\\.`); // weekKey is like 2026-W49: no special characters
  await Fabric.updateMany({ newArrival: true, batchKey: { $ne: null, $not: sameWeek } }, { $set: { newArrival: false } });
  await SyncBatch.updateMany({ status: "live", key: { $ne: key } }, { $set: { status: "archived" } });
  batch.status = "live";
  batch.publishedAt = new Date();
  await batch.save();

  const { purged, removed } = await pruneBatches(keep);
  return { published: res.modifiedCount, purged, removed };
}

/**
 * Retires batches: their fabrics become "archived" (hidden everywhere, but kept with their image hash so nothing is
 * recreated by accident), their images are deleted from Cloudinary, and a photo that shows up in Drive again later
 * restocks the same record instead of creating a new one.
 */
async function purgeBatches(keys: string[]): Promise<{ fabrics: number; images: number; removed: RemovedBatch[] }> {
  const fabrics = await Fabric.find({ batchKey: { $in: keys } }).select("fabricId batchKey images.publicId").lean();
  const publicIds = [...new Set(fabrics.flatMap((f) => f.images.map((i) => i.publicId)))];
  for (let i = 0; i < publicIds.length; i += 100) {
    await cloudinary.api.delete_resources(publicIds.slice(i, i + 100), { resource_type: "image", invalidate: true });
  }
  const now = new Date();
  await Fabric.updateMany(
    { batchKey: { $in: keys } },
    { $set: { status: "archived", newArrival: false, decommissionedAt: now, imagesPurgedAt: now } },
  );

  const batches = await SyncBatch.find({ key: { $in: keys } }).select("key weekKey").lean();
  const removed: RemovedBatch[] = batches.map((b) => {
    const mine = fabrics.filter((f) => f.batchKey === b.key);
    return { key: b.key, weekKey: b.weekKey, fabrics: mine.length, images: new Set(mine.flatMap((f) => f.images.map((i) => i.publicId))).size };
  });
  for (const r of removed) {
    await SyncBatch.updateOne({ key: r.key }, { $set: { status: "purged", purgedAt: now, purgedFabrics: r.fabrics, purgedImages: r.images } });
  }
  return { fabrics: fabrics.length, images: publicIds.length, removed };
}

/**
 * Keeps the newest `keep` WEEKS of live/archived stock (every push of a kept week stays); retires every older week.
 * A batch still waiting for approval is never touched here: only the owner can discard it.
 */
export async function pruneBatches(keep: number): Promise<{ purged: number; removed: RemovedBatch[] }> {
  const active = await SyncBatch.find({ status: { $in: ["live", "archived"] } }).sort({ publishedAt: -1 });
  const weeks: string[] = [];
  for (const b of active) if (!weeks.includes(b.weekKey)) weeks.push(b.weekKey);
  const keepWeeks = new Set(weeks.slice(0, keep));
  const drop = active.filter((b) => !keepWeeks.has(b.weekKey));
  if (drop.length === 0) return { purged: 0, removed: [] };
  const r = await purgeBatches(drop.map((b) => b.key));
  console.log(`Decommissioned ${drop.length} batch(es): ${r.removed.map((b) => `${b.key} (${b.fabrics} fabrics, ${b.images} images)`).join(", ")}.`);
  return { purged: drop.length, removed: r.removed };
}

/** The owner rejected a staged batch: nothing goes live, its fabrics are archived and its images deleted. */
export async function discardBatch(key: string): Promise<{ fabrics: number; images: number }> {
  const batch = await SyncBatch.findOne({ key }).lean();
  if (!batch) throw new Error(`No sync batch "${key}"`);
  if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}, only a staged batch can be discarded`);
  const r = await purgeBatches([key]);
  return { fabrics: r.fabrics, images: r.images };
}
