/**
 * Archives duplicate fabric records (hidden from the site, search and counts; nothing is deleted).
 *
 *   npm run archive:dry -- --name "Blue Cotton Cashmere" --keep FB-000592,FB-000600     # lists only (default)
 *   npm run archive:apply -- --name "Blue Cotton Cashmere" --keep FB-000592,FB-000600   # performs the write
 *
 * Rules:
 *  - only PUBLISHED records of type "fabric" whose name is exactly --name are archived;
 *  - every ID in --keep must exist, be published and have that exact name, otherwise the script aborts;
 *  - nothing else is touched: other names, other statuses and customer photos are never changed;
 *  - the record and its image hash stay in the database, so a re-import skips the image instead of recreating it.
 */
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { Fabric } from "../src/lib/Fabric";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const get = (flag: string) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function main(): Promise<void> {
  const name = get("--name");
  const keep = (get("--keep") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!name || keep.length === 0) throw new Error('Usage: --name "<exact fabric name>" --keep FB-000001,FB-000002 [--apply]');

  const env = requireEnv(["MONGODB_URI"]);
  mongoose.set("autoIndex", false); // never create/alter indexes from this script
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

  const same = await Fabric.find({ name, type: "fabric" }).select("fabricId status").sort({ fabricId: 1 }).lean();
  const byStatus: Record<string, number> = {};
  for (const d of same) byStatus[d.status] = (byStatus[d.status] ?? 0) + 1;
  console.log(`Records named exactly "${name}": ${same.length}`, JSON.stringify(byStatus));

  for (const id of keep) {
    const d = same.find((x) => x.fabricId === id);
    if (!d || d.status !== "published") throw new Error(`Keep ID ${id} is not a published "${name}" record. Aborting, nothing changed.`);
  }

  const toArchive = same.filter((d) => d.status === "published" && !keep.includes(d.fabricId));
  console.log(`Keep (stay published): ${keep.join(", ")}`);
  console.log(`To archive (${toArchive.length}): ${toArchive.map((d) => d.fabricId).join(", ") || "(none)"}`);

  if (!apply) {
    console.log("\nDRY RUN: nothing was written. Re-run with --apply to archive these records.");
  } else if (toArchive.length) {
    const res = await Fabric.bulkWrite(
      toArchive.map((d) => ({
        updateOne: { filter: { _id: d._id, name, type: "fabric", status: "published" }, update: { $set: { status: "archived" } } },
      })),
      { ordered: false },
    );
    console.log(`\nApplied. matched=${res.matchedCount} modified=${res.modifiedCount}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.message : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
