/**
 * Starts the ₦59K Gift orders again from nothing. Deletes EVERY gift order (real and test) from the database,
 * the per-IP order counts, and the order number counters (the next order is GIFT-0001 again), empties the
 * Sheet's orders tab under the header row, and removes the old "Test orders" tab if it is still there.
 *   npx tsx scripts/gift-reset.ts          only counts what would go
 *   npx tsx scripts/gift-reset.ts --yes    deletes it
 * The gift prices saved on the admin page are kept.
 */
import "./lib/config";
import mongoose from "mongoose";
import { connectDb } from "../src/lib/db";
import { Counter } from "../src/lib/Counter";
import { GiftOrder } from "../src/lib/gift/GiftOrder";
import { GiftRateHit } from "../src/lib/gift/rate-limit";
import { clearOrderRows, deleteTab, readSpreadsheetInfo, sheetTarget } from "../src/lib/gift/sheets";

const OLD_TEST_TAB = process.env.GIFT_SHEET_TAB_TEST?.trim() || "Test orders";

async function main() {
  await connectDb();
  const target = sheetTarget();
  const orders = await GiftOrder.countDocuments({});
  const tests = await GiftOrder.countDocuments({ isTest: true });
  const hits = await GiftRateHit.countDocuments({});
  const info = target ? await readSpreadsheetInfo(target.id) : null;
  console.log(`Gift orders in the database: ${orders} (${tests} test). Per-IP order counts: ${hits}.`);
  if (info) console.log(`Sheet "${info.title}", tabs: ${info.tabs.join(", ")}`);
  if (!process.argv.includes("--yes")) {
    console.log("Nothing deleted. Run again with --yes to delete all of it.");
    return;
  }

  const res = await GiftOrder.deleteMany({});
  await GiftRateHit.deleteMany({});
  await Counter.deleteMany({ _id: { $in: ["giftOrder", "giftOrderTest"] } });
  console.log(`Database: deleted ${res.deletedCount} gift orders; numbers restart at GIFT-0001.`);

  if (target && info) {
    await clearOrderRows(target);
    console.log(`Sheet: emptied tab "${target.tab}" (header row kept).`);
    if (OLD_TEST_TAB !== target.tab && (await deleteTab(target.id, OLD_TEST_TAB))) console.log(`Sheet: removed tab "${OLD_TEST_TAB}".`);
  } else {
    console.log("Sheet: GIFT_SHEET_ID is not set, the Sheet was not touched.");
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
