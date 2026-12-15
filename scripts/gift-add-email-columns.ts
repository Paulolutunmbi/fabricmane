/**
 * One-off: appends "Confirmation email sent" and "Reminder sent" at the END of the Orders and Test orders headers
 * (appending means no formula, dropdown or colour rule moves), copies the header look from "Order ref" and widens the
 * filter. Safe to run again. "Buyer email" is already the customer email column.
 *   npx tsx scripts/gift-add-email-columns.ts          dry run
 *   npx tsx scripts/gift-add-email-columns.ts --yes    does it
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { columnLetter, readHeaders, sheetsBatchUpdate, sheetsGet, sheetTarget, writeRange } from "../src/lib/gift/sheets";

const apply = process.argv.includes("--yes");
const NEW = [GIFT.sheetColumns.confirmationEmailSent, GIFT.sheetColumns.reminderSent];

async function main() {
  const real = sheetTarget();
  if (!real) throw new Error("GIFT_SHEET_ID is not set");
  const meta = (await sheetsGet(real.id, "?fields=sheets.properties(sheetId,title,gridProperties)")) as {
    sheets: { properties: { sheetId: number; title: string; gridProperties: { columnCount: number } } }[];
  };
  for (const t of [real, sheetTarget(true)!]) {
    const sheet = meta.sheets.find((s) => s.properties.title === t.tab)?.properties;
    if (!sheet) { console.log(`Tab "${t.tab}" missing, skipped`); continue; }
    const headers = await readHeaders(t);
    const add = NEW.filter((h) => !headers.includes(h));
    if (!add.length) { console.log(`Tab "${t.tab}": already has both columns.`); continue; }
    console.log(`Tab "${t.tab}": ${apply ? "adding" : "would add"} ${add.join(", ")} after column ${columnLetter(headers.length - 1)}.`);
    if (!apply) continue;
    const start = headers.length;
    const end = start + add.length;
    const requests: unknown[] = [];
    if (sheet.gridProperties.columnCount < end) requests.push({ appendDimension: { sheetId: sheet.sheetId, dimension: "COLUMNS", length: end - sheet.gridProperties.columnCount } });
    requests.push({ updateDimensionProperties: { range: { sheetId: sheet.sheetId, dimension: "COLUMNS", startIndex: start, endIndex: end }, properties: { pixelSize: 150 }, fields: "pixelSize" } });
    await sheetsBatchUpdate(t.id, requests);
    await writeRange(t, `${columnLetter(start)}1:${columnLetter(end - 1)}1`, [add]);
    await sheetsBatchUpdate(t.id, [
      { copyPaste: { source: { sheetId: sheet.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 }, destination: { sheetId: sheet.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: start, endColumnIndex: end }, pasteType: "PASTE_FORMAT" } },
      { setBasicFilter: { filter: { range: { sheetId: sheet.sheetId, startRowIndex: 0, endRowIndex: 2005, startColumnIndex: 0, endColumnIndex: end } } } },
    ]);
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
