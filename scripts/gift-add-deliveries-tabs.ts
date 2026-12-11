/**
 * Creates the "Deliveries" and "Test deliveries" tabs (one row per delivery address of an order) with their headers
 * and basic formatting (bold dark header, frozen first row, column widths, filter). Safe to run again: a tab that
 * exists is left alone.
 *   npx tsx scripts/gift-add-deliveries-tabs.ts          dry run
 *   npx tsx scripts/gift-add-deliveries-tabs.ts --yes    does it
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { deliveriesTarget, readSpreadsheetInfo, sheetsBatchUpdate, writeRange } from "../src/lib/gift/sheets";

const apply = process.argv.includes("--yes");
const HEADERS = Object.values(GIFT.deliveryColumns);
const WIDTHS = [110, 90, 130, 160, 140, 320, 120, 120, 110, 260];

async function main() {
  const real = deliveriesTarget();
  if (!real) throw new Error("GIFT_SHEET_ID is not set");
  const info = await readSpreadsheetInfo(real.id);
  for (const t of [real, deliveriesTarget(true)!]) {
    if (info.tabs.includes(t.tab)) { console.log(`Tab "${t.tab}" already exists.`); continue; }
    console.log(`${apply ? "Creating" : "Would create"} tab "${t.tab}" with ${HEADERS.length} headers.`);
    if (!apply) continue;
    const res = (await sheetsBatchUpdate(t.id, [{ addSheet: { properties: { title: t.tab, gridProperties: { rowCount: 2005, columnCount: HEADERS.length, frozenRowCount: 1 } } } }])) as { replies: { addSheet: { properties: { sheetId: number } } }[] };
    const sheetId = res.replies[0].addSheet.properties.sheetId;
    await writeRange(t, `A1:${String.fromCharCode(64 + HEADERS.length)}1`, [HEADERS]);
    await sheetsBatchUpdate(t.id, [
      { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { backgroundColor: { red: 0.17, green: 0.17, blue: 0.17 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }, wrapStrategy: "WRAP" } }, fields: "userEnteredFormat(backgroundColor,textFormat,wrapStrategy)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: 2005 }, cell: { userEnteredFormat: { wrapStrategy: "WRAP", verticalAlignment: "TOP" } }, fields: "userEnteredFormat(wrapStrategy,verticalAlignment)" } },
      ...WIDTHS.map((w, i) => ({ updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 }, properties: { pixelSize: w }, fields: "pixelSize" } })),
      { setBasicFilter: { filter: { range: { sheetId, startRowIndex: 0, endRowIndex: 2005, startColumnIndex: 0, endColumnIndex: HEADERS.length } } } },
    ]);
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
