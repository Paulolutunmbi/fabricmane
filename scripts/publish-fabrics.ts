/**
 * One-off catalogue publisher.
 *
 *   npm run catalogue:dry                 # counts only, writes nothing (default)
 *   npm run catalogue:publish             # performs the writes
 *
 * Flags: --metadata <path>   (default ./fabric-metadata.json)
 *        --include-unnamed-customer-photos   also publish customer photos that have no name
 *
 * For every record still in "needs_review" (records past review are never touched):
 *  - type is set: "customer_photo" if its image hash is on the customer-photo list, else "fabric";
 *  - name, price and priceUnit are refreshed from fabric-metadata.json (matched by image hash);
 *  - it is published only if it has a name. Unnamed records stay in "needs_review".
 * Customer photos are tagged and kept out of the fabric catalogue by `type`; nothing is deleted.
 */
import path from "node:path";
import mongoose from "mongoose";
import { requireEnv } from "./lib/config";
import { loadMetadata, priceFrom } from "./lib/metadata";
import { Fabric, type FabricType } from "../src/lib/Fabric";
import { pricePerYard } from "../src/lib/price";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const includeUnnamedCustomers = argv.includes("--include-unnamed-customer-photos");
const metaFlag = argv.indexOf("--metadata");
const metadataPath = path.resolve(process.cwd(), metaFlag >= 0 ? argv[metaFlag + 1] : "fabric-metadata.json");

async function main(): Promise<void> {
  const env = requireEnv(["MONGODB_URI"]);
  const meta = await loadMetadata(metadataPath);

  mongoose.set("autoIndex", false); // never create/alter indexes from this script
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

  const docs = await Fabric.find({})
    .select("fabricId type name price priceUnit status images.contentHash")
    .lean();

  const ops: Parameters<typeof Fabric.bulkWrite>[0] = [];
  const count = {
    total: docs.length,
    alreadyPastReview: 0,
    tagCustomer: 0,
    tagFabric: 0,
    refreshed: 0,
    publishFabrics: 0,
    publishCustomerPhotos: 0,
    stayNeedsReviewFabrics: 0,
    stayNeedsReviewCustomerPhotos: 0,
  };

  for (const d of docs) {
    if (d.status !== "needs_review") {
      count.alreadyPastReview++;
      continue;
    }
    const hash = d.images[0]?.contentHash ?? "";
    const type: FabricType = meta.excluded.has(hash) ? "customer_photo" : "fabric";
    const info = meta.byHash[hash];
    const name = info ? (info.fabric ?? "") : d.name;
    const { price, priceUnit } = info ? priceFrom(info) : { price: d.price ?? null, priceUnit: d.priceUnit ?? null };

    const publish = name !== "" || (type === "customer_photo" && includeUnnamedCustomers);
    const typeChanged = d.type !== type;
    const refreshed = name !== d.name || price !== (d.price ?? null) || priceUnit !== (d.priceUnit ?? null);

    const isCustomer = type === "customer_photo";
    if (typeChanged) count[isCustomer ? "tagCustomer" : "tagFabric"]++;
    if (refreshed) count.refreshed++;
    if (publish) count[isCustomer ? "publishCustomerPhotos" : "publishFabrics"]++;
    else count[isCustomer ? "stayNeedsReviewCustomerPhotos" : "stayNeedsReviewFabrics"]++;

    const set: Record<string, unknown> = { type, name, price, priceUnit, priceSort: pricePerYard(price, priceUnit) };
    if (publish) set.status = "published";
    ops.push({ updateOne: { filter: { _id: d._id, status: "needs_review" }, update: { $set: set } } });
  }

  console.log(JSON.stringify(count, null, 2));

  if (!apply) {
    console.log("\nDRY RUN: nothing was written. Re-run with --apply to perform these changes.");
  } else {
    const res = await Fabric.bulkWrite(ops, { ordered: false });
    console.log(`\nApplied. matched=${res.matchedCount} modified=${res.modifiedCount}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("\nAborted:", err instanceof Error ? err.name : "error");
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
