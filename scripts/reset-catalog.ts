/**
 * DESTRUCTIVE one-off reset of the fabric catalogue (Step 4 of the history import).
 *   npx tsx scripts/reset-catalog.ts --dry-run     counts only, deletes nothing (always run this first)
 *   npx tsx scripts/reset-catalog.ts               shows the counts, then asks you to type a confirmation phrase
 *
 * REMOVED
 *   Cloudinary: every image under fabricmane/fabrics (EXCEPT the customer photos) and everything under fabricmane/looks
 *   MongoDB:    every Fabric record except customer photos, all Look, SyncBatch, SyncLog, AdminLog and PendingChange records
 *   The fabricId counter is reset to 0 (next fabric = FB-000001).
 * KEPT
 *   The customer photos (type "customer_photo": records and Cloudinary images), renumbered CP-0001, CP-0002 ...
 *   because their old IDs (FB-000194 ...) would collide with the restarted FB numbers.
 *   SyncSettings, SiteContent, categories, admin login attempts, everything outside the two Cloudinary folders.
 * Refuses to run unless scripts/backup-catalog.ts saved a backup in the last 24 hours.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { v2 as cloudinary } from "cloudinary";
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { configureCloudinary } from "./lib/cloudinary";
import { Fabric } from "../src/lib/Fabric";
import { Look } from "../src/lib/Look";
import { Counter } from "../src/lib/Counter";
import { SyncBatch, SyncLog } from "../src/lib/Sync";
import { AdminLog, PendingChange } from "../src/lib/admin/models";

const DRY = process.argv.includes("--dry-run");
const PHRASE = "DELETE THE FABRIC CATALOGUE";

function recentBackup(): string | null {
  const root = path.resolve("backups");
  if (!existsSync(root)) return null;
  const dirs = readdirSync(root).filter((d) => existsSync(path.join(root, d, "_done.json"))).sort();
  const last = dirs[dirs.length - 1];
  if (!last) return null;
  return Date.now() - statSync(path.join(root, last, "_done.json")).mtimeMs < 24 * 3600 * 1000 ? last : null;
}

async function listPublicIds(prefix: string): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const res = (await cloudinary.api.resources({ type: "upload", resource_type: "image", prefix, max_results: 500, next_cursor: cursor })) as {
      resources: { public_id: string }[];
      next_cursor?: string;
    };
    ids.push(...res.resources.map((r) => r.public_id));
    cursor = res.next_cursor;
  } while (cursor);
  return ids;
}

async function deleteIds(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    await cloudinary.api.delete_resources(ids.slice(i, i + 100), { resource_type: "image", invalidate: true });
    console.log(`  Cloudinary: deleted ${Math.min(i + 100, ids.length)} / ${ids.length}`);
  }
}

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  configureCloudinary();
  try {
    const backup = recentBackup();
    if (!backup && !DRY) throw new Error("No backup from the last 24 hours. Run: npx tsx scripts/backup-catalog.ts");

    const customers = await Fabric.find({ type: "customer_photo" }).sort({ fabricId: 1 }).select("fabricId images.publicId status").lean();
    const keepIds = new Set(customers.flatMap((c) => c.images.map((i) => i.publicId)));
    const toDeleteFabrics = await Fabric.countDocuments({ type: { $ne: "customer_photo" } });
    const dbIds = (await Fabric.find({ type: { $ne: "customer_photo" } }).select("images.publicId").lean()).flatMap((f) => f.images.map((i) => i.publicId));
    const fabricImages = await listPublicIds("fabricmane/fabrics/");
    const lookImages = await listPublicIds("fabricmane/looks/");
    const fabricDelete = [...new Set([...fabricImages, ...dbIds])].filter((id) => !keepIds.has(id));
    const counts = {
      looks: await Look.countDocuments(),
      batches: await SyncBatch.countDocuments(),
      logs: await SyncLog.countDocuments(),
      adminLogs: await AdminLog.countDocuments(),
      pending: await PendingChange.countDocuments(),
    };

    console.log("\n=== WHAT WILL HAPPEN ===");
    console.log(`MongoDB   delete ${toDeleteFabrics} fabric record(s), ${counts.looks} Look(s), ${counts.batches} SyncBatch(es), ${counts.logs} SyncLog(s), ${counts.adminLogs} AdminLog(s), ${counts.pending} PendingChange(s)`);
    console.log(`          keep ${customers.length} customer photo(s), renumbered CP-0001 to CP-${String(customers.length).padStart(4, "0")}; reset the fabricId counter to 0`);
    console.log(`Cloudinary delete ${fabricDelete.length} image(s) from fabricmane/fabrics and ${lookImages.length} from fabricmane/looks`);
    console.log(`          keep ${keepIds.size} customer-photo image(s) (${fabricImages.filter((id) => keepIds.has(id)).length} found in fabricmane/fabrics)`);
    console.log(`Backup    ${backup ?? "(none: dry run only)"}`);
    if (DRY) return console.log("\nDRY RUN: nothing was deleted.");

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`\nThis cannot be undone. Type exactly "${PHRASE}" to continue: `)).trim();
    rl.close();
    if (answer !== PHRASE) throw new Error("Confirmation phrase did not match. Nothing was deleted.");

    // Cloudinary first: if this stops half way, run the script again, it lists what is still there.
    await deleteIds(fabricDelete);
    await deleteIds(lookImages);
    try {
      await cloudinary.api.delete_folder("fabricmane/looks");
    } catch {
      console.log("  (the empty folder fabricmane/looks could not be removed: harmless)");
    }

    const del = await Fabric.deleteMany({ type: { $ne: "customer_photo" } });
    await Look.deleteMany({});
    await SyncBatch.deleteMany({});
    await SyncLog.deleteMany({});
    await AdminLog.deleteMany({});
    await PendingChange.deleteMany({});
    console.log(`MongoDB: ${del.deletedCount} fabric record(s) deleted`);

    for (let i = 0; i < customers.length; i++) {
      const id = `CP-${String(i + 1).padStart(4, "0")}`;
      await Fabric.updateOne({ fabricId: customers[i].fabricId }, { $set: { fabricId: id } });
    }
    await Counter.updateOne({ _id: "fabricId" }, { $set: { seq: 0 } }, { upsert: true });
    console.log(`Customer photos renumbered (${customers.length}); fabricId counter reset to 0.`);
    console.log("\nDone. The storefront is empty until the import runs: now run  npx tsx scripts/bootstrap-import.ts");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error("\nStopped:", e instanceof Error ? e.message : e);
  process.exit(1);
});
