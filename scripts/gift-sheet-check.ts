/**
 * Read-only check of the gift orders Sheet: confirms the service account can open it, lists its tabs, and lists
 * any missing column headers in the orders tab (and in the "Test orders" tab when there is one). Also prints the "boxes left" number.
 *   npx tsx scripts/gift-sheet-check.ts
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { missingHeaders, readHeaders, readPaidBoxes, readSpreadsheetInfo, sheetTarget } from "../src/lib/gift/sheets";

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
    const missing = missingHeaders(await readHeaders(t));
    console.log(`Tab "${t.tab}": ${missing.length ? `missing headers: ${missing.join(", ")}` : `all ${Object.keys(GIFT.sheetColumns).length} headers found`}`);
    if (missing.length) ok = false;
  }
  if (!ok) {
    process.exitCode = 1;
    return;
  }

  const paid = await readPaidBoxes(real);
  console.log(`Boxes paid (tab "${real.tab}"): ${paid}. Boxes left: ${Math.max(0, GIFT.maxBoxes - paid)} of ${GIFT.maxBoxes}.`);

}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
