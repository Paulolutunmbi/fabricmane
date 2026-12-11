/**
 * Read-only check of the gift orders Sheet: confirms the service account can open it, lists its tabs, and lists
 * any missing column headers in the orders tab (and in the "Test orders" tab when there is one): all 26, including
 * "Gift tier", which should sit right after "Order ref". Also prints the "boxes left" number (both tiers together).
 *   npx tsx scripts/gift-sheet-check.ts
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { columnLetter, deliveriesTarget, missingDeliveryHeaders, missingHeaders, readHeaders, readPaidBoxes, readSpreadsheetInfo, sheetTarget } from "../src/lib/gift/sheets";

const TOTAL = Object.keys(GIFT.sheetColumns).length;
const { ref: REF, giftTier: TIER } = GIFT.sheetColumns;

async function main() {
  const real = sheetTarget();
  if (!real) throw new Error("GIFT_SHEET_ID is not set (add it to .env.local)");

  const info = await readSpreadsheetInfo(real.id);
  console.log(`Access OK: "${info.title}". Tabs: ${info.tabs.join(", ")}`);

  let ok = true;
  const test = sheetTarget(true);
  for (const t of test && info.tabs.includes(test.tab) ? [real, test] : [real]) {
    if (!info.tabs.includes(t.tab)) {
      console.log(`Tab "${t.tab}": MISSING`);
      ok = false;
      continue;
    }
    const headers = await readHeaders(t);
    const missing = missingHeaders(headers);
    console.log(`Tab "${t.tab}": ${missing.length ? `missing headers: ${missing.join(", ")}` : `all ${TOTAL} headers found`}`);
    if (missing.includes(TIER)) console.log(`  Add it with: npx tsx scripts/gift-add-tier-column.ts (dry run first, then --yes)`);
    const ref = headers.indexOf(REF);
    const tier = headers.indexOf(TIER);
    if (ref !== -1 && tier !== -1 && tier !== ref + 1) {
      // Not an error (columns are found by name), only a note that the layout differs from the template.
      console.log(`  Note: "${TIER}" is in column ${columnLetter(tier)}, not right after "${REF}" (${columnLetter(ref)}).`);
    }
    if (missing.length) ok = false;
  }
  for (const t of [deliveriesTarget()!, deliveriesTarget(true)!]) {
    if (!info.tabs.includes(t.tab)) {
      console.log(`Tab "${t.tab}": MISSING (create it with: npx tsx scripts/gift-add-deliveries-tabs.ts --yes)`);
      ok = false;
      continue;
    }
    const missing = missingDeliveryHeaders(await readHeaders(t));
    console.log(`Tab "${t.tab}": ${missing.length ? `missing headers: ${missing.join(", ")}` : `all ${Object.keys(GIFT.deliveryColumns).length} headers found`}`);
    if (missing.length) ok = false;
  }
  if (!ok) {
    process.exitCode = 1;
    return;
  }

  const paid = await readPaidBoxes(real);
  console.log(`Boxes paid (tab "${real.tab}", both tiers together): ${paid}. Boxes left: ${Math.max(0, GIFT.maxBoxes - paid)} of ${GIFT.maxBoxes}.`);

}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
