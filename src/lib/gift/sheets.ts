/**
 * Google Sheet mirror of the gift orders. Server-side only (no Next.js imports, so the scripts can use it too).
 *
 * MongoDB is the source of truth; the Sheet is the owner's working copy. Columns are found by their header name in
 * row 1, never by position, so the owner can move columns. Rows are appended with valueInputOption=RAW, so a card
 * message starting with = + - @ stays plain text and phone numbers are never read as formulas.
 *
 * Env: GOOGLE_SERVICE_ACCOUNT_JSON (existing), GIFT_SHEET_ID, GIFT_SHEET_TAB (default "Orders"), GIFT_SHEET_TAB_TEST
 * (default "Test orders"). Real orders go to the orders tab; test orders (GIFT_TEST_MODE=1) go to the test tab, which
 * never counts towards "boxes left". The Sheet is private: no route returns its data, except the single "boxes left" number.
 */
import { JWT } from "google-auth-library";
import { connectDb } from "../db";
import { lagosDateTime, parseLagosDateTime } from "./dates";
import { boxesHeld } from "./lifecycle";
import { deliveriesOf, GiftOrder, giftTestMode, type IGiftOrder } from "./GiftOrder";
import { AREA_LABELS, GIFT, type DeliveryColumnKey, type SheetColumnKey } from "./settings";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export interface SheetTarget {
  id: string;
  tab: string;
}

/** The Sheet and the tab for real orders (default) or test orders; null when GIFT_SHEET_ID is not set ("no sheet" mode). */
export function sheetTarget(test = false): SheetTarget | null {
  const id = (process.env.GIFT_SHEET_ID ?? "").trim();
  if (!id) return null;
  const tab = test ? process.env.GIFT_SHEET_TAB_TEST?.trim() || "Test orders" : process.env.GIFT_SHEET_TAB?.trim() || "Orders";
  return { id, tab };
}

let auth: JWT | null = null;

function credentials(): { client_email?: string; private_key?: string } {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "").trim();
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set");
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"); // plain JSON or base64 of it
  return JSON.parse(json) as { client_email?: string; private_key?: string };
}

async function accessToken(): Promise<string> {
  if (!auth) {
    const c = credentials();
    auth = new JWT({ email: c.client_email, key: c.private_key, scopes: [SCOPE] });
  }
  const { token } = await auth.getAccessToken();
  if (!token) throw new Error("Could not get a Google access token (check GOOGLE_SERVICE_ACCOUNT_JSON)");
  return token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Short error text from a Google response (status + Google's message; never the request data). */
async function googleError(res: Response): Promise<string> {
  let message = res.statusText;
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    message = body.error?.message ?? message;
  } catch {
    /* not JSON */
  }
  return `Google Sheets ${res.status}: ${message}`.slice(0, 300);
}

/** A Sheets API call with up to 3 tries (backoff) on HTTP 429 and 5xx. Throws with a short message otherwise. */
async function sheetsFetch(url: string, init: RequestInit = {}, tries = 3): Promise<unknown> {
  let last = "";
  for (let i = 0; i < tries; i++) {
    if (i > 0) await sleep(600 * 3 ** (i - 1)); // 0.6 s, then 1.8 s
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...init.headers },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      last = `Google Sheets request failed: ${err instanceof Error ? err.message : "network error"}`;
      continue; // network errors and timeouts are retried too
    }
    if (res.ok) return res.json();
    last = await googleError(res);
    if (res.status !== 429 && res.status < 500) break;
  }
  throw new Error(last);
}

const range = (tab: string, a1: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${a1}`);

/** Column letter for a 0-based index: 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Row 1 of the tab. */
export async function readHeaders(target: SheetTarget): Promise<string[]> {
  const data = (await sheetsFetch(`${API}/${target.id}/values/${range(target.tab, "1:1")}`)) as { values?: string[][] };
  return (data.values?.[0] ?? []).map((h) => String(h).trim());
}

/** Header names from the settings that are not in row 1. */
export function missingHeaders(headers: string[]): string[] {
  return Object.values(GIFT.sheetColumns).filter((name) => !headers.includes(name));
}

/** Column index of every known header. Throws a message naming any missing header. */
export function columnIndexes(headers: string[], tab: string): Record<SheetColumnKey, number> {
  const missing = missingHeaders(headers);
  if (missing.length) throw new Error(`Missing column header${missing.length > 1 ? "s" : ""} in tab "${tab}": ${missing.join(", ")}`);
  const cols = GIFT.sheetColumns;
  return Object.fromEntries((Object.keys(cols) as SheetColumnKey[]).map((k) => [k, headers.indexOf(cols[k])])) as Record<SheetColumnKey, number>;
}

type SheetOrder = Pick<
  IGiftOrder,
  | "ref" | "giftTier" | "createdAt" | "buyerName" | "buyerPhone" | "buyerEmail" | "giftOption" | "quantity" | "unitPrice" | "boxSubtotal"
  | "deliveryArea" | "state" | "deliveryFee" | "total" | "corporate" | "recipientName" | "recipientPhone" | "deliveryAddress"
  | "preferredDeliveryDate" | "cardMessage" | "ambassadorCode" | "paymentStatus" | "fulfilmentStatus" | "notes"
  | "confirmationEmailSentAt" | "reminderSentAt"
> & { deliveries?: IGiftOrder["deliveries"] };

/** The values of one order by column key (numbers stay numbers; a quote order's fee and total say "To be confirmed"). */
export function sheetValues(o: SheetOrder): Record<SheetColumnKey, string | number> {
  const many = deliveriesOf(o).length > 1;
  const multiple = many ? GIFT.multipleAddressesText(deliveriesOf(o).length) : "";
  return {
    ref: o.ref,
    giftTier: (GIFT.tiers[o.giftTier] ?? GIFT.tiers["59k"]).name, // orders from before the tiers have none: 59K
    createdAt: lagosDateTime(o.createdAt),
    buyerName: o.buyerName,
    buyerPhone: o.buyerPhone,
    buyerEmail: o.buyerEmail,
    giftOption: o.giftOption,
    quantity: o.quantity,
    unitPrice: o.unitPrice,
    boxSubtotal: o.boxSubtotal,
    deliveryArea: many ? "Multiple" : AREA_LABELS[o.deliveryArea],
    state: many ? "Multiple" : o.state,
    deliveryFee: o.deliveryFee ?? GIFT.toBeConfirmed,
    total: o.total ?? GIFT.toBeConfirmed,
    corporate: o.corporate ? "Yes" : "No",
    recipientName: many ? "Multiple" : o.recipientName,
    recipientPhone: many ? "Multiple" : o.recipientPhone,
    deliveryAddress: many ? multiple : o.deliveryAddress,
    preferredDeliveryDate: many ? "Multiple" : o.preferredDeliveryDate,
    cardMessage: o.cardMessage,
    ambassadorCode: o.ambassadorCode,
    paymentStatus: o.paymentStatus,
    fulfilmentStatus: o.fulfilmentStatus,
    notes: o.notes,
    confirmationEmailSent: o.confirmationEmailSentAt ? lagosDateTime(o.confirmationEmailSentAt) : "",
    reminderSent: o.reminderSentAt ? lagosDateTime(o.reminderSentAt) : "",
  };
}

/** A full row in the tab's own column order; columns the website does not know stay empty. */
export function buildRow(values: Partial<Record<SheetColumnKey, string | number>>, headers: string[], tab: string): (string | number)[] {
  const idx = columnIndexes(headers, tab);
  const row: (string | number)[] = new Array(headers.length).fill("");
  for (const key of Object.keys(values) as SheetColumnKey[]) row[idx[key]] = values[key] ?? "";
  return row;
}

/** Appends rows at the end of the tab (RAW, INSERT_ROWS). */
export async function appendRows(target: SheetTarget, rows: (string | number)[][]): Promise<void> {
  const url = `${API}/${target.id}/values/${range(target.tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  await sheetsFetch(url, { method: "POST", body: JSON.stringify({ majorDimension: "ROWS", values: rows }) });
}

/** The spreadsheet title and tab names (used by the check script to confirm access). */
export async function readSpreadsheetInfo(id: string): Promise<{ title: string; tabs: string[] }> {
  const data = (await sheetsFetch(`${API}/${id}?fields=properties.title,sheets.properties.title`)) as {
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };
  return { title: data.properties?.title ?? "", tabs: (data.sheets ?? []).map((s) => s.properties?.title ?? "") };
}

/** Empties every row under the headers (row 1 is kept). Used by scripts/gift-reset.ts only. */
export async function clearOrderRows(target: SheetTarget): Promise<void> {
  await sheetsFetch(`${API}/${target.id}/values/${range(target.tab, "A2:ZZZ")}:clear`, { method: "POST", body: "{}" });
}

/** The numeric sheetId of a tab (needed by batchUpdate requests). Throws if the tab is missing. */
async function tabSheetId(id: string, tab: string): Promise<number> {
  const data = (await sheetsFetch(`${API}/${id}?fields=sheets.properties(sheetId,title)`)) as {
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };
  const sheetId = data.sheets?.find((s) => s.properties?.title === tab)?.properties?.sheetId;
  if (sheetId === undefined) throw new Error(`No tab "${tab}" in the Sheet`);
  return sheetId;
}

/**
 * Inserts one empty column at a 0-based index, copying the format of the column before it. Google shifts every
 * reference to the columns after it, as when a person inserts a column: formulas in other tabs (the Read me counts),
 * dropdowns, colour rules and the filter. Used by scripts/gift-add-tier-column.ts only.
 */
export async function insertColumn(target: SheetTarget, index: number): Promise<void> {
  const sheetId = await tabSheetId(target.id, target.tab);
  const request = { insertDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: index, endIndex: index + 1 }, inheritFromBefore: index > 0 } };
  await sheetsFetch(`${API}/${target.id}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: [request] }) });
}

/** Values of a range, rows first. `formulas` returns formulas as typed (=SUMIFS(...)) instead of their results. */
export async function readRange(target: SheetTarget, a1: string, formulas = false): Promise<unknown[][]> {
  const render = formulas ? "&valueRenderOption=FORMULA" : "";
  const data = (await sheetsFetch(`${API}/${target.id}/values/${range(target.tab, a1)}?majorDimension=ROWS${render}`)) as { values?: unknown[][] };
  return data.values ?? [];
}

/** Writes values into a range as plain text/numbers (RAW). */
export async function writeRange(target: SheetTarget, a1: string, values: (string | number)[][]): Promise<void> {
  await sheetsFetch(`${API}/${target.id}/values/${range(target.tab, a1)}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ majorDimension: "ROWS", values }),
  });
}

/**
 * Copies a tab (headers, formatting, dropdowns and rows) to a new tab placed right after it. Throws if the source
 * tab is missing. Used by one-off maintenance only.
 */
export async function duplicateTab(id: string, from: string, to: string): Promise<void> {
  const data = (await sheetsFetch(`${API}/${id}?fields=sheets.properties(sheetId,title,index)`)) as {
    sheets?: { properties?: { sheetId?: number; title?: string; index?: number } }[];
  };
  const src = data.sheets?.find((s) => s.properties?.title === from)?.properties;
  if (src?.sheetId === undefined) throw new Error(`No tab "${from}" in the Sheet`);
  const request = { duplicateSheet: { sourceSheetId: src.sheetId, insertSheetIndex: (src.index ?? 0) + 1, newSheetName: to } };
  await sheetsFetch(`${API}/${id}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: [request] }) });
}

/**
 * Boxes paid so far: the sum of Quantity on rows whose Payment status is "Paid" (trimmed, any case). Reads row 1
 * to find the two columns, then both columns in ONE values:batchGet call. Not cached here (see boxes-left.ts).
 */
export async function readPaidBoxes(target: SheetTarget): Promise<number> {
  const idx = columnIndexes(await readHeaders(target), target.tab);
  const q = columnLetter(idx.quantity);
  const p = columnLetter(idx.paymentStatus);
  const url =
    `${API}/${target.id}/values:batchGet?majorDimension=COLUMNS&valueRenderOption=UNFORMATTED_VALUE` +
    `&ranges=${range(target.tab, `${q}2:${q}`)}&ranges=${range(target.tab, `${p}2:${p}`)}`;
  const data = (await sheetsFetch(url)) as { valueRanges?: { values?: unknown[][] }[] };
  const quantities = data.valueRanges?.[0]?.values?.[0] ?? [];
  const statuses = data.valueRanges?.[1]?.values?.[0] ?? [];
  const paid = GIFT.paymentStatus.paid.toLowerCase();
  let sum = 0;
  statuses.forEach((s, i) => {
    if (String(s ?? "").trim().toLowerCase() !== paid) return;
    const n = Number(quantities[i]);
    if (Number.isFinite(n) && n > 0) sum += n;
  });
  return sum;
}

// ── Sending orders ───────────────────────────────────────────────────────────────────────────────────────────

const CLAIM_MS = 2 * 60 * 1000;

/**
 * Sends one order to the Sheet and records the result on the order (sheetSyncedAt, or sheetError). A short claim
 * stops two requests from sending the same order at the same moment. Never throws.
 *   "sent" = row added; "skipped" = already sent or being sent by another request; "failed" = see sheetError.
 */
export async function syncOrderToSheet(orderId: string): Promise<"sent" | "skipped" | "failed"> {
  await connectDb();
  const now = new Date();
  const order = await GiftOrder.findOneAndUpdate(
    { _id: orderId, sheetSyncedAt: null, $or: [{ sheetClaimedAt: null }, { sheetClaimedAt: { $lt: new Date(now.getTime() - CLAIM_MS) } }] },
    { $set: { sheetClaimedAt: now } },
    { returnDocument: "after" },
  ).lean();
  if (!order) return "skipped";
  const target = sheetTarget(order.isTest);
  try {
    if (!target) throw new Error("GIFT_SHEET_ID is not set");
    const headers = await readHeaders(target);
    const rowToAppend = buildRow(sheetValues(order), headers, target.tab); // throws first if a header is missing
    // Deliveries first, so a failure leaves no half-written order row; a retry skips refs already in the tab.
    const dt = deliveriesTarget(order.isTest);
    if (dt) {
      const dHeaders = await readHeaders(dt);
      const rows = deliveryRows(order, dHeaders);
      const refCol = columnLetter(dHeaders.indexOf(GIFT.deliveryColumns.ref));
      const existing = (await readRange(dt, `${refCol}2:${refCol}`)).map((r) => String(r[0] ?? "").trim());
      if (!existing.includes(order.ref)) await appendRows(dt, rows);
    }
    await appendRows(target, [rowToAppend]);
    await GiftOrder.updateOne({ _id: order._id }, { $set: { sheetSyncedAt: new Date(), sheetError: null, sheetClaimedAt: null } });
    console.log(`Gift order ${order.ref} sent to the Sheet (tab "${target.tab}")`);
    return "sent";
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sheet error";
    await GiftOrder.updateOne({ _id: order._id }, { $set: { sheetError: message.slice(0, 300), sheetClaimedAt: null } }).catch(() => undefined);
    console.error(`Gift order ${order.ref} not sent to the Sheet: ${message}`);
    return "failed";
  }
}

/**
 * Sends orders that have no sheetSyncedAt yet, oldest first: real orders, or only test orders in test mode.
 * Stops at the first failure (the Sheet is most likely unreachable). Returns how many were sent and tried.
 */
export async function syncUnsentOrders(limit: number, excludeId?: string): Promise<{ sent: number; tried: number }> {
  await connectDb();
  const filter: Record<string, unknown> = { sheetSyncedAt: null, isTest: currentModeFilter() };
  if (excludeId) filter._id = { $ne: excludeId };
  const pending = await GiftOrder.find(filter).sort({ createdAt: 1 }).limit(limit).select({ _id: 1 }).lean();
  let sent = 0;
  let tried = 0;
  for (const p of pending) {
    tried++;
    const result = await syncOrderToSheet(String(p._id));
    if (result === "failed") break;
    if (result === "sent") sent++;
  }
  return { sent, tried };
}

/** Number of orders not yet in the Sheet (real orders, or test orders in test mode). */
export async function countUnsent(): Promise<number> {
  await connectDb();
  return GiftOrder.countDocuments({ sheetSyncedAt: null, isTest: currentModeFilter() });
}

/** Real orders only, or test orders only in test mode (isTest is missing on very old orders, hence $ne). */
function currentModeFilter(): boolean | { $ne: true } {
  return giftTestMode() ? true : { $ne: true };
}

// ── Raw access for maintenance scripts and tab set-up ────────────────────────────────────────────────────────

/** GET on the spreadsheet resource, e.g. sheetsGet(id, "?fields=sheets.conditionalFormats"). */
export async function sheetsGet(id: string, query = ""): Promise<unknown> {
  return sheetsFetch(`${API}/${id}${query}`);
}

/** One batchUpdate with several requests (add tab, formatting, dropdowns...). Throws with a short message. */
export async function sheetsBatchUpdate(id: string, requests: unknown[]): Promise<unknown> {
  return sheetsFetch(`${API}/${id}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
}

// ── Deliveries tab ───────────────────────────────────────────────────────────────────────────────────────────

/** The Deliveries tab (real orders) or "Test deliveries" (test mode), in the same Sheet. */
export function deliveriesTarget(test = false): SheetTarget | null {
  const id = (process.env.GIFT_SHEET_ID ?? "").trim();
  if (!id) return null;
  return { id, tab: test ? process.env.GIFT_SHEET_TAB_DELIVERIES_TEST?.trim() || "Test deliveries" : process.env.GIFT_SHEET_TAB_DELIVERIES?.trim() || "Deliveries" };
}

export function missingDeliveryHeaders(headers: string[]): string[] {
  return Object.values(GIFT.deliveryColumns).filter((h) => !headers.includes(h));
}

/** One Deliveries row per address of the order, in the tab's own column order. */
export function deliveryRows(o: Pick<SheetOrder, "ref"> & Parameters<typeof deliveriesOf>[0], headers: string[]): (string | number)[][] {
  const missing = missingDeliveryHeaders(headers);
  if (missing.length) throw new Error(`Missing column header${missing.length > 1 ? "s" : ""} in the Deliveries tab: ${missing.join(", ")}`);
  return deliveriesOf(o).map((d) => {
    const values: Record<DeliveryColumnKey, string | number> = {
      ref: o.ref, number: d.number, boxes: d.boxes, recipientName: d.recipientName, recipientPhone: d.recipientPhone, deliveryAddress: d.deliveryAddress,
      state: d.state, preferredDeliveryDate: d.preferredDeliveryDate, deliveryFee: d.deliveryFee ?? GIFT.toBeConfirmed, cardMessage: d.cardMessage,
    };
    const row: (string | number)[] = new Array(headers.length).fill("");
    for (const k of Object.keys(values) as DeliveryColumnKey[]) row[headers.indexOf(GIFT.deliveryColumns[k])] = values[k];
    return row;
  });
}

// ── Reading and updating order rows by Order ref ─────────────────────────────────────────────────────────────

export interface SheetRow {
  /** 1-based row number in the tab. */
  rowNumber: number;
  /** Cell text by header name. */
  cells: Record<string, string>;
}

/** Every order row of a tab (rows with an Order ref), cells keyed by header. One headers call plus one values call. */
export async function readOrderTable(target: SheetTarget): Promise<{ headers: string[]; rows: SheetRow[] }> {
  const headers = await readHeaders(target);
  const last = columnLetter(Math.max(headers.length, 1) - 1);
  const values = await readRange(target, `A2:${last}`);
  const refAt = headers.indexOf(GIFT.sheetColumns.ref);
  const rows: SheetRow[] = [];
  values.forEach((r, i) => {
    if (refAt === -1 || !String(r[refAt] ?? "").trim()) return;
    rows.push({ rowNumber: i + 2, cells: Object.fromEntries(headers.map((h, c) => [h, String(r[c] ?? "").trim()])) });
  });
  return { headers, rows };
}

/** Boxes that count against the limit according to the Sheet (Paid, or Awaiting payment and not expired). */
export async function readHeldBoxes(target: SheetTarget, now: Date = new Date()): Promise<number> {
  const { rows } = await readOrderTable(target);
  const c = GIFT.sheetColumns;
  return boxesHeld(
    rows.map((r) => ({
      quantity: Number(r.cells[c.quantity]),
      paymentStatus: r.cells[c.paymentStatus] ?? "",
      createdAt: parseLagosDateTime(r.cells[c.createdAt] ?? "") ?? new Date(0), // unreadable date: treated as old, so unpaid ones stop counting
    })),
    now,
  );
}

/** Writes cells (header name -> value) on the row of one order. Returns false when the ref is not in the tab. */
export async function updateOrderCells(target: SheetTarget, ref: string, cells: Record<string, string>): Promise<boolean> {
  const { headers, rows } = await readOrderTable(target);
  const row = rows.find((r) => r.cells[GIFT.sheetColumns.ref] === ref);
  if (!row) return false;
  for (const [header, value] of Object.entries(cells)) {
    const at = headers.indexOf(header);
    if (at === -1) throw new Error(`No column "${header}" in tab "${target.tab}"`);
    await writeRange(target, `${columnLetter(at)}${row.rowNumber}`, [[value]]);
  }
  return true;
}
