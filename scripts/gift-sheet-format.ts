/**
 * Sets the dropdowns and colour rules in the Orders and Test orders tabs through the API (safe to run again: it
 * replaces the rules it made). The Sheet template had none, so this creates them.
 *   Payment status: dropdown (Awaiting payment, Awaiting delivery quote, Quote sent, Paid, Expired, Cancelled, Refunded)
 *                   and colours (Paid green, Awaiting payment amber, quote blue, Expired grey, Cancelled/Refunded red)
 *   Fulfilment status: dropdown (New, Packing, Dispatched, Delivered)
 *   npx tsx scripts/gift-sheet-format.ts
 */
import "./lib/config";
import { GIFT } from "../src/lib/gift/settings";
import { readHeaders, sheetsBatchUpdate, sheetsGet, sheetTarget } from "../src/lib/gift/sheets";

const ps = GIFT.paymentStatus;
const PAYMENT = [ps.awaitingPayment, ps.awaitingQuote, ps.quoteSent, ps.paid, ps.expired, ps.cancelled, ps.refunded];
const FULFILMENT = ["New", "Packing", "Dispatched", "Delivered"];
const rgb = (r: number, g: number, b: number) => ({ red: r / 255, green: g / 255, blue: b / 255 });
const COLOURS: [string, ReturnType<typeof rgb>][] = [
  [ps.paid, rgb(201, 235, 208)],
  [ps.awaitingPayment, rgb(255, 235, 179)],
  [ps.awaitingQuote, rgb(205, 225, 250)],
  [ps.quoteSent, rgb(205, 225, 250)],
  [ps.expired, rgb(217, 217, 217)],
  [ps.cancelled, rgb(246, 205, 205)],
  [ps.refunded, rgb(246, 205, 205)],
];

async function main() {
  const real = sheetTarget();
  if (!real) throw new Error("GIFT_SHEET_ID is not set");
  const meta = (await sheetsGet(real.id, "?fields=sheets(properties(sheetId,title),conditionalFormats)")) as {
    sheets: { properties: { sheetId: number; title: string }; conditionalFormats?: unknown[] }[];
  };
  const requests: unknown[] = [];
  for (const t of [real, sheetTarget(true)!]) {
    const sheet = meta.sheets.find((s) => s.properties.title === t.tab);
    if (!sheet) { console.log(`Tab "${t.tab}" missing, skipped`); continue; }
    const sheetId = sheet.properties.sheetId;
    const headers = await readHeaders(t);
    const pay = headers.indexOf(GIFT.sheetColumns.paymentStatus);
    const ful = headers.indexOf(GIFT.sheetColumns.fulfilmentStatus);
    const col = (c: number) => ({ sheetId, startRowIndex: 1, endRowIndex: 2005, startColumnIndex: c, endColumnIndex: c + 1 });
    const list = (values: string[]) => ({ condition: { type: "ONE_OF_LIST", values: values.map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false });
    for (let i = (sheet.conditionalFormats ?? []).length - 1; i >= 0; i--) requests.push({ deleteConditionalFormatRule: { sheetId, index: i } });
    requests.push({ setDataValidation: { range: col(pay), rule: list(PAYMENT) } }, { setDataValidation: { range: col(ful), rule: list(FULFILMENT) } });
    COLOURS.forEach(([text, colour], i) =>
      requests.push({ addConditionalFormatRule: { index: i, rule: { ranges: [col(pay)], booleanRule: { condition: { type: "TEXT_EQ", values: [{ userEnteredValue: text }] }, format: { backgroundColor: colour } } } } }),
    );
    console.log(`Tab "${t.tab}": dropdowns and ${COLOURS.length} colour rules set.`);
  }
  await sheetsBatchUpdate(real.id, requests);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
