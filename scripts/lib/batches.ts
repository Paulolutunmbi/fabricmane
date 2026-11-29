import { v2 as cloudinary } from "cloudinary";
import { Fabric } from "../../src/lib/Fabric";
import { SyncBatch } from "../../src/lib/Sync";

/**
 * Batch lifecycle, shared by the sync script and (later) the admin page's Publish button.
 * Callers must have connected Mongoose and configured Cloudinary. Callers refresh the storefront cache afterwards.
 */

/** Makes a staged batch live: its named fabrics go from "draft" to "published" and become the new arrivals. */
export async function publishBatch(key: string, keep: number): Promise<{ published: number; purged: number }> {
  const batch = await SyncBatch.findOne({ key });
  if (!batch) throw new Error(`No sync batch "${key}"`);
  if (batch.status !== "staged") throw new Error(`Batch "${key}" is ${batch.status}, only a staged batch can be published`);

  const res = await Fabric.updateMany(
    { fabricId: { $in: batch.fabricIds }, status: "draft" },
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
 * Keeps the newest `keep` live/archived batches (and the newest staged one). Every older batch is decommissioned:
 *  - its fabrics become "archived" (hidden everywhere, but kept with their image hash so nothing is recreated by accident);
 *  - their images are deleted from Cloudinary to save space;
 *  - if the same photo shows up in Drive again later, the sync restocks that record instead of creating a new one.
 */
export async function pruneBatches(keep: number): Promise<{ purged: number }> {
  const active = await SyncBatch.find({ status: { $in: ["live", "archived"] } }).sort({ publishedAt: -1 });
  const staged = await SyncBatch.find({ status: "staged" }).sort({ createdAt: -1 });
  const drop = [...active.slice(keep), ...staged.slice(1)];
  if (drop.length === 0) return { purged: 0 };

  const dropKeys = drop.map((b) => b.key);
  const fabrics = await Fabric.find({ batchKey: { $in: dropKeys } }).select("fabricId images.publicId").lean();
  const publicIds = [...new Set(fabrics.flatMap((f) => f.images.map((i) => i.publicId)))];

  for (let i = 0; i < publicIds.length; i += 100) {
    await cloudinary.api.delete_resources(publicIds.slice(i, i + 100), { resource_type: "image", invalidate: true });
  }
  const now = new Date();
  await Fabric.updateMany(
    { batchKey: { $in: dropKeys } },
    { $set: { status: "archived", newArrival: false, decommissionedAt: now, imagesPurgedAt: now } },
  );
  await SyncBatch.updateMany({ key: { $in: dropKeys } }, { $set: { status: "purged", purgedAt: now } });
  console.log(`Decommissioned ${drop.length} batch(es): ${fabrics.length} fabric(s) archived, ${publicIds.length} image(s) deleted from Cloudinary.`);
  return { purged: drop.length };
}
