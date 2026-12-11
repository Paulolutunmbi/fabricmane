import { cacheLife } from "next/cache";
import { connectDb } from "../db";
import { GiftOrder, giftTestMode } from "./GiftOrder";
import { boxesHeld, boxesLeftFrom } from "./lifecycle";
import { readHeldBoxes, sheetTarget } from "./sheets";

/**
 * Boxes held according to the database: Paid, plus Awaiting payment and not yet expired. Real orders only (test
 * orders only in test mode). This is the fallback when the Sheet cannot be read: never "unlimited".
 */
export async function dbBoxesHeld(now: Date = new Date()): Promise<number> {
  await connectDb();
  const rows = await GiftOrder.find({ isTest: giftTestMode() ? true : { $ne: true } })
    .select({ quantity: 1, paymentStatus: 1, createdAt: 1 })
    .lean();
  return boxesHeld(rows, now);
}

/** Boxes held, from the Sheet when it can be read (Tope's edits win), otherwise from the database. Never throws. */
export async function boxesHeldNow(now: Date = new Date()): Promise<number> {
  const target = sheetTarget(giftTestMode());
  if (target) {
    try {
      return await readHeldBoxes(target, now);
    } catch (err) {
      console.error(`Boxes left: Sheet unreadable, using the database (${err instanceof Error ? err.message : "error"})`);
    }
  }
  return dbBoxesHeld(now);
}

/** Exact boxes left, not cached: used by the order route to refuse an order that is too big. */
export async function getBoxesLeftExact(): Promise<number> {
  return boxesLeftFrom(await boxesHeldNow());
}

/** Boxes left for the pages, cached for 60 seconds (a failure falls back to the database inside boxesHeldNow). */
async function cachedBoxesLeft(): Promise<number> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return boxesLeftFrom(await boxesHeldNow());
}

/** Boxes left for the pages. Null only if even the database cannot be read (the page then hides the counter). */
export async function getBoxesLeft(): Promise<number | null> {
  try {
    return await cachedBoxesLeft();
  } catch {
    return null;
  }
}
