/**
 * Sends every real gift order that is not in the Google Sheet yet (no sheetSyncedAt), oldest first, and prints how many.
 *   npx tsx scripts/gift-sync-sheet.ts
 * Checks first that the tab has all 26 headers (including "Gift tier", "Confirmation email sent" and "Reminder sent"): if one is missing nothing is sent, because every
 * row would fail. Uses GIFT_SHEET_ID / GIFT_SHEET_TAB from .env.local; in test mode (GIFT_TEST_MODE=1) it sends test orders to GIFT_SHEET_TAB_TEST instead. Each order is sent once: re-running it never duplicates a row it already sent.
 */
import "./lib/config";
import mongoose from "mongoose";
import { giftTestMode } from "../src/lib/gift/GiftOrder";
import { countUnsent, deliveriesTarget, missingDeliveryHeaders, missingHeaders, readHeaders, sheetTarget, syncUnsentOrders } from "../src/lib/gift/sheets";

async function main() {
  const target = sheetTarget(giftTestMode());
  if (!target) throw new Error("GIFT_SHEET_ID is not set (add it to .env.local)");
  const before = await countUnsent();
  console.log(`Orders not in the Sheet: ${before}. Sending to tab "${target.tab}"...`);
  if (!before) return;
  const missing = missingHeaders(await readHeaders(target));
  if (missing.length) {
    console.error(`Tab "${target.tab}" is missing: ${missing.join(", ")}. Nothing was sent.`);
    if (missing.includes("Gift tier")) console.error("Add it with: npx tsx scripts/gift-add-tier-column.ts (dry run first, then --yes)");
    process.exitCode = 1;
    return;
  }
  const dt = deliveriesTarget(giftTestMode());
  const dMissing = dt ? missingDeliveryHeaders(await readHeaders(dt)) : [];
  if (dMissing.length) {
    console.error(`Tab "${dt?.tab}" is missing: ${dMissing.join(", ")}. Nothing was sent. Create it with: npx tsx scripts/gift-add-deliveries-tabs.ts --yes`);
    process.exitCode = 1;
    return;
  }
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
