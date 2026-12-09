/**
 * Sends every gift order that is not in the Google Sheet yet (no sheetSyncedAt), oldest first, and prints how many.
 *   npx tsx scripts/gift-sync-sheet.ts
 * Uses GIFT_SHEET_ID / GIFT_SHEET_TAB from .env.local. With GIFT_TEST_MODE=1 it sends only test orders (to the test
 * tab); without it, only real orders. Each order is sent once: re-running it never duplicates a row it already sent.
 */
import "./lib/config";
import mongoose from "mongoose";
import { giftTestMode } from "../src/lib/gift/GiftOrder";
import { countUnsent, sheetTarget, syncUnsentOrders } from "../src/lib/gift/sheets";

async function main() {
  const test = giftTestMode();
  const target = sheetTarget(test);
  if (!target) throw new Error("GIFT_SHEET_ID is not set (add it to .env.local)");
  const before = await countUnsent();
  console.log(`${test ? "Test" : "Real"} orders not in the Sheet: ${before}. Sending to tab "${target.tab}"...`);
  if (!before) return;
  const { sent } = await syncUnsentOrders(before);
  const after = await countUnsent();
  console.log(`Sent ${sent}. Still not in the Sheet: ${after}.`);
  if (after) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
