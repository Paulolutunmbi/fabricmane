/**
 * One-off: adds the "Gift tier" column right after "Order ref" in the "Orders" and "Test orders" tabs, and fills it
 * with "The ₦59K Gift" on every existing order row (every order placed before The Signature Gift existed).
 *   npx tsx scripts/gift-add-tier-column.ts          dry run: reads the Sheet and says what it would do
 *   npx tsx scripts/gift-add-tier-column.ts --yes    does it
 * Safe to run again: a tab that already has "Gift tier" is left alone.
 *
 * Why insert a column (and not just type a header in an empty column): Google then shifts every reference to the
 * columns after "Order ref", exactly as when a person uses Insert > Column. In the template that is:
 *   - Read me:     =SUMIFS(Orders!$G:$G,Orders!$U:$U,"Paid")  -> $H:$H and $V:$V   (boxes sold, so boxes left)
 *                  =COUNTIF(Orders!$U:$U,"Awaiting payment")   -> $V:$V
 *                  =COUNTIF(Orders!$U:$U,"Awaiting delivery quote") -> $V:$V
 *   - Orders and Test orders: the dropdowns (Delivery area J, Corporate N, Payment status U, Fulfilment status V),
 *     the colour rules on Payment status (U), and the filter A1:W -> A1:X.
 * The script prints the Read me formulas afterwards so they can be checked by eye.
 * Run it BEFORE deploying the Signature tier: until "Gift tier" exists, new orders cannot be written to the Sheet
 * (they stay safe in MongoDB, and scripts/gift-sync-sheet.ts sends them afterwards).
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { columnLetter, insertColumn, readHeaders, readRange, readSpreadsheetInfo, sheetTarget, writeRange, type SheetTarget } from "../src/lib/gift/sheets";

const apply = process.argv.includes("--yes");
const TIER = GIFT.sheetColumns.giftTier;
const REF = GIFT.sheetColumns.ref;
const README_TAB = "Read me";

async function addColumn(t: SheetTarget): Promise<boolean> {
  const headers = await readHeaders(t);
  const at = headers.indexOf(TIER);
  if (at !== -1) {
    console.log(`Tab "${t.tab}": "${TIER}" is already there (column ${columnLetter(at)}). Nothing to do.`);
    return true;
  }
  const ref = headers.indexOf(REF);
  if (ref === -1) {
    console.log(`Tab "${t.tab}": no "${REF}" header in row 1, so the column was not added. Fix the header first.`);
    return false;
  }
  const col = ref + 1;
  const letter = columnLetter(col);
  const refLetter = columnLetter(ref);
  const refs = (await readRange(t, `${refLetter}2:${refLetter}`)).map((r) => String(r[0] ?? "").trim());
  const last = refs.reduce((n, v, i) => (v ? i + 1 : n), 0); // rows 2..last+1 hold orders
  const filled = refs.slice(0, last).filter(Boolean).length;
  const name = GIFT.tiers["59k"].name;
  if (!apply) {
    console.log(`Tab "${t.tab}": would insert "${TIER}" as column ${letter} (after "${REF}" in ${refLetter}), moving ${headers.slice(col).length} columns one to the right, and write "${name}" on ${filled} existing order row(s).`);
    return true;
  }
  await insertColumn(t, col);
  const values: string[][] = [[TIER], ...refs.slice(0, last).map((v) => [v ? name : ""])];
  await writeRange(t, `${letter}1:${letter}${values.length}`, values);
  console.log(`Tab "${t.tab}": inserted "${TIER}" as column ${letter} and wrote "${name}" on ${filled} order row(s).`);
  return true;
}

async function main() {
  const real = sheetTarget();
  if (!real) throw new Error("GIFT_SHEET_ID is not set (add it to .env.local)");
  const info = await readSpreadsheetInfo(real.id);
  console.log(`${apply ? "APPLYING" : "DRY RUN (add --yes to apply)"}: "${info.title}". Tabs: ${info.tabs.join(", ")}`);

  const test = sheetTarget(true);
  let ok = true;
  for (const t of test ? [real, test] : [real]) {
    if (!info.tabs.includes(t.tab)) {
      console.log(`Tab "${t.tab}": not in the Sheet, skipped.`);
      continue;
    }
    ok = (await addColumn(t)) && ok;
  }

  if (info.tabs.includes(README_TAB)) {
    const cells = await readRange({ id: real.id, tab: README_TAB }, "A1:H80", true);
    const formulas = cells.flatMap((row, r) =>
      row.map((v, c) => ({ cell: `${columnLetter(c)}${r + 1}`, v: String(v ?? "") })).filter((x) => x.v.startsWith("=")),
    );
    console.log(`\n"${README_TAB}" formulas${apply ? " now" : ""} (check that Quantity and Payment status are the columns they name):`);
    for (const f of formulas) console.log(`  ${f.cell}: ${f.v}`);
    if (!formulas.length) console.log("  (none found)");
  }
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
