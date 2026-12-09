/**
 * Creates the indexes of the gift campaign's own collections (giftorders, giftratehits). Run once per database;
 * safe to run again (existing indexes are left as they are). Touches no other collection.
 *   npx tsx scripts/gift-setup-indexes.ts
 * The web app never builds indexes (autoIndex is off), and the unique index on submissionId is what stops a
 * double click from making two orders, so run this before the campaign goes live.
 */
import "./lib/config";
import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { GiftOrder } from "../src/lib/gift/GiftOrder";
import { GiftRateHit } from "../src/lib/gift/rate-limit";

async function main() {
  await connectDb();
  for (const model of [GiftOrder, GiftRateHit]) {
    await model.createCollection().catch(() => undefined); // already exists
    await model.createIndexes();
    const names = (await model.collection.indexes()).map((i) => i.name).join(", ");
    console.log(`${model.collection.collectionName}: ${names}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
