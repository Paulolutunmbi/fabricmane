/**
 * Live stock of the gift campaign. Server-side only.
 * Counted from the Sheet when it can be read (the owner's edits win: a row marked Paid, Expired or deleted counts as
 * such), plus the orders that are not in the Sheet yet; from the database alone when the Sheet is unreachable.
 * Test orders are never counted (in test mode only test orders are).
 */
import { cacheLife, cacheTag } from "next/cache";
import { Counter } from "../Counter";
import { connectDb } from "../db";
import { parseLagosDateTime } from "./dates";
import { GiftOrder, giftTestMode } from "./GiftOrder";
import { GIFT } from "./settings";
import { readOrderTable, sheetTarget } from "./sheets";
import { stockFrom, type Stock, type StockRow } from "./stock-rules";

export interface SheetSnapshot {
  readAt: number;
  rows: Map<string, StockRow>;
}

/** The orders tab as it is now, or null when it cannot be read. Never throws. */
export async function readSheetSnapshot(): Promise<SheetSnapshot | null> {
  const target = sheetTarget(giftTestMode());
  if (!target) return null;
  const readAt = Date.now();
  const c = GIFT.sheetColumns;
  try {
    const { rows } = await readOrderTable(target);
    return {
      readAt,
      rows: new Map(
        rows.map((r) => [
          r.cells[c.ref],
          {
            quantity: Number(r.cells[c.quantity]),
            paymentStatus: r.cells[c.paymentStatus] ?? "",
            createdAt: parseLagosDateTime(r.cells[c.createdAt] ?? "") ?? new Date(0), // unreadable date: treated as old, so unpaid ones stop counting
            giftTier: (r.cells[c.giftTier] ?? "").toLowerCase() === GIFT.tiers.signature.name.toLowerCase() ? ("signature" as const) : ("59k" as const),
            giftOption: r.cells[c.giftOption] ?? "",
          },
        ]),
      ),
    };
  } catch (err) {
    console.error(`Gift stock: Sheet unreadable, using the database (${err instanceof Error ? err.message : "error"})`);
    return null;
  }
}

/** What is left right now, not cached. */
export async function readStock(sheet: SheetSnapshot | null, now: Date = new Date()): Promise<Stock> {
  await connectDb();
  const docs = await GiftOrder.find({ isTest: giftTestMode() ? true : { $ne: true } })
    .select({ ref: 1, quantity: 1, paymentStatus: 1, createdAt: 1, giftTier: 1, giftOption: 1, sheetSyncedAt: 1 })
    .lean();
  if (!sheet) return stockFrom(docs, now);
  // An order that reached the Sheet before we read it, but is not in it, was deleted there by the owner: not counted.
  const notYetThere = docs.filter((d) => !sheet.rows.has(d.ref) && (!d.sheetSyncedAt || d.sheetSyncedAt.getTime() > sheet.readAt - 10_000));
  return stockFrom([...sheet.rows.values(), ...notYetThere], now);
}

/** Refreshed by the order route the moment an order is saved, so a sold piece disappears from the pages at once. */
export const STOCK_TAG = "gift-stock";

async function cachedStock(): Promise<Stock> {
  "use cache";
  cacheTag(STOCK_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return readStock(await readSheetSnapshot());
}

/** Stock for the pages: fresh after every order; edits made in the Sheet show within a few minutes. Null when even the database cannot be read (the pages then show no number). */
export async function getStock(): Promise<Stock | null> {
  try {
    return await cachedStock();
  } catch {
    return null;
  }
}

const LOCK_ID = "giftStockLock";
const LEASE_MS = 20_000;
const WAIT_MS = 10_000;

/**
 * Runs `work` while holding the one stock lock, so two buyers can never both take the last piece: orders are checked
 * and saved one after the other. The lock frees itself after LEASE_MS if a server dies while holding it.
 */
export async function withStockLock<T>(work: () => Promise<T>): Promise<T> {
  await connectDb();
  const giveUp = Date.now() + WAIT_MS;
  let until = 0;
  for (;;) {
    const now = Date.now();
    until = now + LEASE_MS;
    try {
      // Matches only a free (or expired) lock; when it is taken, the upsert hits the existing _id and fails with 11000.
      await Counter.findOneAndUpdate({ _id: LOCK_ID, seq: { $lt: now } }, { $set: { seq: until } }, { upsert: true });
      break;
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      if (now > giveUp) throw new Error("Gift stock lock is busy");
      await new Promise((r) => setTimeout(r, 100 + Math.random() * 150));
    }
  }
  try {
    return await work();
  } finally {
    await Counter.updateOne({ _id: LOCK_ID, seq: until }, { $set: { seq: 0 } }).catch(() => undefined);
  }
}
