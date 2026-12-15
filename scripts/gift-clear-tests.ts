/**
 * Deletes TEST gift orders (isTest: true) and nothing else.
 *   npx tsx scripts/gift-clear-tests.ts          only counts them
 *   npx tsx scripts/gift-clear-tests.ts --yes    deletes them and restarts TEST numbers at TEST-0001
 * Real orders (GIFT-0001, ...) and their counter are never touched. The Sheet is not touched either: delete the rows
 * in the "Test orders" tab by hand (or run scripts/gift-reset.ts, which empties both tabs).
 */
import "./lib/config";
import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { Counter } from "../src/lib/Counter";
import { GiftOrder } from "../src/lib/gift/GiftOrder";

async function main() {
  await connectDb();
  const filter = { isTest: true } as const;
  const count = await GiftOrder.countDocuments(filter);
  const real = await GiftOrder.countDocuments({ isTest: { $ne: true } });
  console.log(`Test orders: ${count}. Real orders (kept): ${real}.`);
  if (!process.argv.includes("--yes")) {
    console.log("Nothing deleted. Run again with --yes to delete the test orders.");
    return;
  }
  const res = await GiftOrder.deleteMany(filter);
  await Counter.deleteOne({ _id: "giftOrderTest" });
  console.log(`Deleted ${res.deletedCount} test orders; TEST numbers restart at TEST-0001.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
