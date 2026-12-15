import { v2 as cloudinary } from "cloudinary";
import { Fabric } from "../../src/lib/Fabric";
import { SyncBatch } from "../../src/lib/Sync";
import { flaggedFabricIds } from "../../src/lib/people";

/**
 * Batch lifecycle, shared by the sync script and the admin page's Publish / Discard buttons.
 * Callers must have connected Mongoose and configured Cloudinary. Callers refresh the storefront cache afterwards.
 */

/** Makes a staged batch live: its named fabrics go from "draft" to "published" and become the new arrivals. */
export async function publishBatch(key: string, keep: number): Promise<{ published: number; purged: number }> {
  const batch = await SyncBatch.findOne({ key });
  if (!batch) throw new Error(`No sync batch "${key}"`);
  if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}, only a staged batch can be published`);

  const held = await flaggedFabricIds(batch.fabricIds); // people-photos stay held back (flag collection and hasPerson)
  const res = await Fabric.updateMany(
    { fabricId: { $in: batch.fabricIds.filter((id) => !held.has(id)) }, status: "draft", hasPerson: { $ne: true } },
    { $set: { status: "published", newArrival: true } },
  );
  // Only the previous sync batches stop being "new". Older records (no batchKey) are never touched.
  await Fabric.updateMany({ newArrival: true, batchKey: { $nin: [null, key] } }, { $set: { newArrival: false } });
  await SyncBatch.updateMany({ status: "live", key: { $ne: key } }, { $set: { status: "archived" } });
  batch.status = "live";
  batch.publishedAt = new Date();
  await batch.save();

  const { purged } = await pruneBatches(keep);
  return { published: res.modifiedCount, purged };
}

/**
 * Retires batches: their fabrics become "archived" (hidden everywhere, but kept with their image hash so nothing is
 * recreated by accident), their images are deleted from Cloudinary, and a photo that shows up in Drive again later
 * restocks the same record instead of creating a new one.
 */
async function purgeBatches(keys: string[]): Promise<{ fabrics: number; images: number }> {
  const fabrics = await Fabric.find({ batchKey: { $in: keys } }).select("fabricId images.publicId").lean();
  const publicIds = [...new Set(fabrics.flatMap((f) => f.images.map((i) => i.publicId)))];
  for (let i = 0; i < publicIds.length; i += 100) {
    await cloudinary.api.delete_resources(publicIds.slice(i, i + 100), { resource_type: "image", invalidate: true });
  }
  const now = new Date();
  await Fabric.updateMany(
    { batchKey: { $in: keys } },
    { $set: { status: "archived", newArrival: false, decommissionedAt: now, imagesPurgedAt: now } },
  );
  await SyncBatch.updateMany({ key: { $in: keys } }, { $set: { status: "purged", purgedAt: now } });
  return { fabrics: fabrics.length, images: publicIds.length };
}

/** Keeps the newest `keep` live/archived batches (and the newest staged one); retires every older one. */
export async function pruneBatches(keep: number): Promise<{ purged: number }> {
  const active = await SyncBatch.find({ status: { $in: ["live", "archived"] } }).sort({ publishedAt: -1 });
  const staged = await SyncBatch.find({ status: "staged" }).sort({ createdAt: -1 });
  const drop = [...active.slice(keep), ...staged.slice(1)];
  if (drop.length === 0) return { purged: 0 };
  const r = await purgeBatches(drop.map((b) => b.key));
  console.log(`Decommissioned ${drop.length} batch(es): ${r.fabrics} fabric(s) archived, ${r.images} image(s) deleted from Cloudinary.`);
  return { purged: drop.length };
}

/** The owner rejected a staged batch: nothing goes live, its fabrics are archived and its images deleted. */
export async function discardBatch(key: string): Promise<{ fabrics: number; images: number }> {
  const batch = await SyncBatch.findOne({ key }).lean();
  if (!batch) throw new Error(`No sync batch "${key}"`);
  if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}, only a staged batch can be discarded`);
  return purgeBatches([key]);
}
