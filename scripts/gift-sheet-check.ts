/**
 * Read-only check of the gift orders Sheet: confirms the service account can open it, lists its tabs, and lists
 * any missing column headers in the real and the test tab. Also prints the "boxes left" number.
 *   npx tsx scripts/gift-sheet-check.ts
 *   npx tsx scripts/gift-sheet-check.ts --append-test    also adds ONE row marked "TEST - delete me" to the test tab
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { appendRows, buildRow, missingHeaders, readHeaders, readPaidBoxes, readSpreadsheetInfo, sheetTarget } from "../src/lib/gift/sheets";

async function main() {
  const real = sheetTarget(false);
  const test = sheetTarget(true);
  if (!real || !test) throw new Error("GIFT_SHEET_ID is not set (add it to .env.local)");

  const info = await readSpreadsheetInfo(real.id);
  console.log(`Access OK: "${info.title}". Tabs: ${info.tabs.join(", ")}`);

  let ok = true;
  for (const t of [real, test]) {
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

  if (process.argv.includes("--append-test")) {
    const headers = await readHeaders(test);
    await appendRows(test, [buildRow({ ref: "TEST - delete me", notes: "TEST - delete me" }, headers, test.tab)]);
    console.log(`Added one row "TEST - delete me" to tab "${test.tab}". Delete it by hand.`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
